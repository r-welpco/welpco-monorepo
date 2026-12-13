import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';
import { UserAccount, AccountType, AccountStatus } from '../entities/user-account.entity';
import { EventPublisherService } from '../events/event-publisher.service';

describe('UsersService', () => {
  let service: UsersService;

  const mockUserRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
  };

  const mockEventPublisher = {
    publishAccountStatusChanged: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getRepositoryToken(UserAccount),
          useValue: mockUserRepository,
        },
        {
          provide: EventPublisherService,
          useValue: mockEventPublisher,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findById', () => {
    const userId = 'user-id';

    it('should return user if found', async () => {
      const user = {
        id: userId,
        email: 'user@example.com',
        accountType: AccountType.CUSTOMER,
        status: AccountStatus.ACTIVE,
      };
      mockUserRepository.findOne.mockResolvedValue(user);

      const result = await service.findById(userId);

      expect(mockUserRepository.findOne).toHaveBeenCalledWith({ where: { id: userId } });
      expect(result).toEqual(user);
    });

    it('should throw NotFoundException if user not found', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);

      await expect(service.findById(userId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('findByEmail', () => {
    const email = 'user@example.com';

    it('should return user if found', async () => {
      const user = {
        id: 'user-id',
        email,
        accountType: AccountType.CUSTOMER,
      };
      mockUserRepository.findOne.mockResolvedValue(user);

      const result = await service.findByEmail(email);

      expect(mockUserRepository.findOne).toHaveBeenCalledWith({ where: { email } });
      expect(result).toEqual(user);
    });

    it('should return null if user not found', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);

      const result = await service.findByEmail(email);

      expect(result).toBeNull();
    });
  });

  describe('deleteAccount', () => {
    const userId = 'user-id';

    it('should successfully deactivate user account', async () => {
      const user = {
        id: userId,
        email: 'user@example.com',
        status: AccountStatus.ACTIVE,
      };
      const deactivatedUser = { ...user, status: AccountStatus.DEACTIVATED };

      mockUserRepository.findOne.mockResolvedValue(user);
      mockUserRepository.save.mockResolvedValue(deactivatedUser);
      mockEventPublisher.publishAccountStatusChanged.mockResolvedValue(undefined);

      await service.deleteAccount(userId);

      expect(mockUserRepository.findOne).toHaveBeenCalledWith({ where: { id: userId } });
      expect(mockUserRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: AccountStatus.DEACTIVATED }),
      );
      expect(mockEventPublisher.publishAccountStatusChanged).toHaveBeenCalled();
    });

    it('should throw NotFoundException if user not found', async () => {
      mockUserRepository.findOne.mockResolvedValue(null);

      await expect(service.deleteAccount(userId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateStatus', () => {
    const userId = 'user-id';

    it('should successfully update user status', async () => {
      const user = {
        id: userId,
        email: 'user@example.com',
        status: AccountStatus.PENDING,
      };
      const updatedUser = { ...user, status: AccountStatus.ACTIVE };

      mockUserRepository.findOne.mockResolvedValue(user);
      mockUserRepository.save.mockResolvedValue(updatedUser);
      mockEventPublisher.publishAccountStatusChanged.mockResolvedValue(undefined);

      const result = await service.updateStatus(userId, AccountStatus.ACTIVE);

      expect(mockUserRepository.findOne).toHaveBeenCalledWith({ where: { id: userId } });
      expect(mockUserRepository.save).toHaveBeenCalled();
      expect(mockEventPublisher.publishAccountStatusChanged).toHaveBeenCalled();
      expect(result.status).toBe(AccountStatus.ACTIVE);
    });
  });

  // Note: markOnboardingComplete has been moved to Profile Management domain
  // These tests are no longer applicable to User Management service
});

