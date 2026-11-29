import { Test, TestingModule } from '@nestjs/testing';
import { HttpException } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersService as DomainUsersService } from '../../domains/user-management/users/users.service';
import {
  SENSITIVE_USER_FIELDS,
  buildUserAccountWithSecrets,
} from '../../test/fixtures/user-account.fixture';

describe('UsersService', () => {
  let service: UsersService;
  let domainUsersService: jest.Mocked<
    Pick<DomainUsersService, 'findById' | 'updateAccount' | 'deleteAccount'>
  >;

  beforeEach(async () => {
    const mockDomainUsersService = {
      findById: jest.fn(),
      updateAccount: jest.fn(),
      deleteAccount: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: DomainUsersService, useValue: mockDomainUsersService },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    domainUsersService = module.get(DomainUsersService);
  });

  describe('findById', () => {
    it('should delegate to domain UsersService.findById and return the public view', async () => {
      domainUsersService.findById.mockResolvedValue(
        buildUserAccountWithSecrets(),
      );

      const result = await service.findById('user-1');

      expect(domainUsersService.findById).toHaveBeenCalledWith('user-1');
      expect(result).toMatchObject({
        id: 'user-1',
        email: 'test@example.com',
        accountType: 'Customer',
        emailVerified: true,
        signupCompleted: true,
      });
      for (const field of SENSITIVE_USER_FIELDS) {
        expect(result).not.toHaveProperty(field);
      }
    });

    it('should propagate errors from domainUsersService', async () => {
      domainUsersService.findById.mockRejectedValue(
        new HttpException('Unauthorized', 401),
      );

      await expect(service.findById('missing')).rejects.toThrow(HttpException);
    });
  });

  describe('updateAccount', () => {
    it('should delegate and return the public view', async () => {
      domainUsersService.updateAccount.mockResolvedValue(
        buildUserAccountWithSecrets({ email: 'new@example.com' }),
      );

      const result = await service.updateAccount('user-1', {
        email: 'new@example.com',
      });

      expect(domainUsersService.updateAccount).toHaveBeenCalledWith('user-1', {
        email: 'new@example.com',
      });
      expect(result.email).toBe('new@example.com');
      for (const field of SENSITIVE_USER_FIELDS) {
        expect(result).not.toHaveProperty(field);
      }
    });
  });

  describe('deactivateAccount', () => {
    it('should delegate to domain UsersService.deleteAccount', async () => {
      domainUsersService.deleteAccount.mockResolvedValue(undefined);

      await service.deactivateAccount('user-1');

      expect(domainUsersService.deleteAccount).toHaveBeenCalledWith('user-1');
    });
  });
});
